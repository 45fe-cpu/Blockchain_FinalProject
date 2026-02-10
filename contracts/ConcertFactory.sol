// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./ConcertInstance.sol";
import "./RewardToken.sol";

contract ConcertFactory {
    address[] public deployedConcerts;
    RewardToken public rewardToken; // ПЕРЕИМЕНОВАНО

    constructor() {
        rewardToken = new RewardToken(address(this));
    }

    function createConcert(string memory _name, uint256 _goal, uint256 _minutes) public {
        ConcertInstance newConcert = new ConcertInstance(
            msg.sender, 
            _name, 
            _goal, 
            _minutes, 
            address(rewardToken) // ПЕРЕИМЕНОВАНО
        );
        
        rewardToken.grantRole(rewardToken.MINTER_ROLE(), address(newConcert));
        deployedConcerts.push(address(newConcert));
    }

    function getDeployedConcerts() public view returns (address[] memory) {
        return deployedConcerts;
    }
}