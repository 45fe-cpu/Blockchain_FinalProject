// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import "./RewardToken.sol";

contract ConcertInstance is ERC721URIStorage {
    address payable public organizer;
    string public concertName;
    uint256 public goal;
    uint256 public deadline;
    uint256 public totalRaised;
    uint256 public ticketCounter;
    bool public isDeleted;

    RewardToken public rewardToken; // ПЕРЕИМЕНОВАНО

    struct TicketSale {
        address seller;
        uint256 price;
        bool isActive;
    }

    mapping(address => uint256) public contributions;
    mapping(uint256 => TicketSale) public market;

    constructor(
        address _organizer, 
        string memory _name, 
        uint256 _goal, 
        uint256 _durationMinutes,
        address _tokenAddress
    ) ERC721(string(abi.encodePacked("Ticket: ", _name)), "TKT") {
        organizer = payable(_organizer);
        concertName = _name;
        goal = _goal;
        deadline = block.timestamp + (_durationMinutes * 1 minutes);
        rewardToken = RewardToken(_tokenAddress); // ПЕРЕИМЕНОВАНО
    }

    function buyTicket() public payable {
        require(!isDeleted, "Deleted");
        require(block.timestamp < deadline, "Ended");
        require(msg.value >= 0.001 ether, "Min 0.001 ETH");

        rewardToken.mint(msg.sender, msg.value * 1000);

        string memory uri = "ipfs://bafkreid7egmnp74c6l5z67vfx47tskekvs7jtwcpdgmp6v3u2xoo4qn5lu"; // Bronze
        if (msg.value >= 0.01 ether) uri = "ipfs://bafkreidlvynp6lftmvzz73xlzsyruz4vydbvolaiszhbfljltkp6ijxdx4"; // VIP
        else if (msg.value >= 0.0075 ether) uri = "ipfs://bafkreiegdigjq3mwteykxkafb473i7nktd4exxbi6djijqma2xpq3weipe"; // Gold
        else if (msg.value >= 0.005 ether) uri = "ipfs://bafkreiatccqppkzcyjidnuhrrspvu6cvo6o4ckv2wmdbovodqznagopnpa"; // Silver

        uint256 tokenId = ticketCounter;
        _safeMint(msg.sender, tokenId);
        _setTokenURI(tokenId, uri);
        
        contributions[msg.sender] += msg.value;
        totalRaised += msg.value;
        ticketCounter++;
    }

    // Рыночные функции
    function listTicket(uint256 tokenId, uint256 price) public {
        require(ownerOf(tokenId) == msg.sender, "Not yours");
        market[tokenId] = TicketSale(msg.sender, price, true);
    }

    function buyFromMarket(uint256 tokenId) public payable {
        TicketSale memory sale = market[tokenId];
        require(sale.isActive, "Not for sale");
        require(msg.value >= sale.price, "Low price");

        delete market[tokenId];
        _transfer(sale.seller, msg.sender, tokenId);
        payable(sale.seller).transfer(msg.value);
    }

    // Вспомогательная функция для фронтенда
    function getUserTickets(address _user) public view returns (uint256[] memory) {
        uint256 count = balanceOf(_user);
        uint256[] memory ids = new uint256[](count);
        uint256 index = 0;
        for (uint256 i = 0; i < ticketCounter; i++) {
            if (_ownerOf(i) == _user) {
                ids[index] = i;
                index++;
            }
        }
        return ids;
    }

    // Стандартные функции управления
    function claimRefund() public {
        require(block.timestamp >= deadline && totalRaised < goal, "Conditions not met");
        uint256 amt = contributions[msg.sender];
        contributions[msg.sender] = 0;
        totalRaised -= amt;
        payable(msg.sender).transfer(amt);
    }

    function withdraw() public {
        require(msg.sender == organizer && totalRaised >= goal && block.timestamp >= deadline, "Denied");
        organizer.transfer(address(this).balance);
    }

    function deleteConcert() public {
        require(msg.sender == organizer && address(this).balance == 0, "Denied");
        isDeleted = true;
    }

    function getTimeLeft() public view returns (uint256) {
        return block.timestamp >= deadline ? 0 : deadline - block.timestamp;
    }
}